from datetime import datetime, timezone
import os
import uuid
import cloudinary
import cloudinary.uploader
from flask import Blueprint, current_app, request
from flask_jwt_extended import jwt_required, get_jwt_identity
from app.extensions import db
from app.models.user import User
from app.models.shipment import Shipment, ShipmentEvent, ShipmentProof

shipments_bp = Blueprint("shipments", __name__)

VALID_STATUSES = {
    "pending",
    "assigned",
    "picked_up",
    "in_transit",
    "delayed",
    "delivered",
    "issue",
}
DRIVER_ALLOWED_STATUSES = {"picked_up", "in_transit", "delayed", "delivered", "issue"}


def generate_tracking_code() -> str:
    prefix = current_app.config.get("TRACKING_PREFIX", "BL")
    for _ in range(5):
        code = f"{prefix}-{uuid.uuid4().hex[:6].upper()}"
        if not db.session.query(Shipment.id).filter_by(tracking_code=code).first():
            return code
    return f"{prefix}-{uuid.uuid4().hex[:8].upper()}"


def get_active_user():
    user_id = int(get_jwt_identity())
    user = db.session.get(User, user_id)
    if not user or not user.is_active:
        return None
    return user


def serialize_shipment(s: Shipment) -> dict:
    return {
        "id": s.id,
        "tracking_code": s.tracking_code,
        "client_name": s.client_name,
        "client_phone": s.client_phone,
        "client_email": s.client_email,
        "pickup_address": s.pickup_address,
        "dropoff_address": s.dropoff_address,
        "cargo_description": s.cargo_description,
        "expected_pieces": s.expected_pieces,
        "status": s.status,
        "driver_id": s.driver_id,
        "driver_name": s.driver.full_name if s.driver else None,
        "scheduled_eta": s.scheduled_eta.isoformat() if s.scheduled_eta else None,
        "revised_eta": s.revised_eta.isoformat() if s.revised_eta else None,
        "delay_reason": s.delay_reason,
        "client_notified_at": s.client_notified_at.isoformat() if s.client_notified_at else None,
        "delivered_at": s.delivered_at.isoformat() if s.delivered_at else None,
        "created_at": s.created_at.isoformat() if s.created_at else None,
    }


# 1. CREATE A SHIPMENT (Admin/Dispatcher only)
@shipments_bp.route("/", methods=["POST"])
@jwt_required()
def create_shipment():
    user = get_active_user()
    if not user:
        return {"error": "Account unavailable"}, 403
    if user.role not in {"admin", "dispatcher"}:
        return {"error": "Unauthorized. Only admins/dispatchers can create shipments."}, 403

    data = request.get_json(silent=True) or {}
    client_name = (data.get("client_name") or "").strip()
    pickup_address = (data.get("pickup_address") or "").strip()
    dropoff_address = (data.get("dropoff_address") or "").strip()

    if not client_name or not pickup_address or not dropoff_address:
        return {"error": "Missing required fields: client_name, pickup_address, dropoff_address"}, 400

    try:
        expected_pieces = int(data.get("expected_pieces", 1))
        if expected_pieces < 1:
            raise ValueError
    except (TypeError, ValueError):
        return {"error": "expected_pieces must be a positive integer"}, 400

    scheduled_eta = None
    if data.get("scheduled_eta"):
        try:
            scheduled_eta = datetime.fromisoformat(data["scheduled_eta"].replace("Z", "+00:00"))
        except ValueError:
            return {"error": "Invalid scheduled_eta ISO format"}, 400

    new_shipment = Shipment(
        tracking_code=generate_tracking_code(),
        client_name=client_name,
        client_phone=(data.get("client_phone") or "").strip() or None,
        client_email=(data.get("client_email") or "").strip().lower() or None,
        pickup_address=pickup_address,
        dropoff_address=dropoff_address,
        cargo_description=(data.get("cargo_description") or "General Cargo").strip(),
        expected_pieces=expected_pieces,
        scheduled_eta=scheduled_eta,
        created_by_id=user.id,
    )

    db.session.add(new_shipment)
    db.session.flush()

    db.session.add(ShipmentEvent(
        shipment_id=new_shipment.id,
        actor_id=user.id,
        event_type="created",
        to_status="pending",
        note="Shipment created",
    ))
    db.session.commit()

    return {
        "message": "Shipment created successfully",
        "shipment": serialize_shipment(new_shipment),
    }, 201


# 2. GET ALL SHIPMENTS (Admin/Dispatcher sees all, Driver sees their own)
@shipments_bp.route("/", methods=["GET"])
@jwt_required()
def get_shipments():
    user = get_active_user()
    if not user:
        return {"error": "Account unavailable"}, 403

    query = Shipment.query
    if user.role == "driver":
        query = query.filter_by(driver_id=user.id)

    status_filter = request.args.get("status")
    if status_filter:
        if status_filter not in VALID_STATUSES:
            return {"error": "Invalid status filter"}, 400
        query = query.filter_by(status=status_filter)

    shipments = query.order_by(Shipment.created_at.desc()).all()
    return {"shipments": [serialize_shipment(s) for s in shipments]}, 200


# 3. ASSIGN A DRIVER (Admin/Dispatcher only)
@shipments_bp.route("/<int:shipment_id>/assign", methods=["PUT"])
@jwt_required()
def assign_driver(shipment_id):
    user = get_active_user()
    if not user:
        return {"error": "Account unavailable"}, 403
    if user.role not in {"admin", "dispatcher"}:
        return {"error": "Unauthorized"}, 403

    data = request.get_json(silent=True) or {}
    try:
        driver_id = int(data.get("driver_id"))
    except (TypeError, ValueError):
        return {"error": "Valid driver_id is required"}, 400

    shipment = db.session.get(Shipment, shipment_id)
    driver = db.session.get(User, driver_id)

    if not shipment:
        return {"error": "Shipment not found"}, 404
    if shipment.status == "delivered":
        return {"error": "Cannot reassign a delivered shipment"}, 400
    if not driver or driver.role != "driver" or not driver.is_active:
        return {"error": "Active driver not found"}, 404

    old_status = shipment.status
    shipment.driver_id = driver.id
    if shipment.status == "pending":
        shipment.status = "assigned"

    db.session.add(ShipmentEvent(
        shipment_id=shipment.id,
        actor_id=user.id,
        event_type="assigned",
        from_status=old_status,
        to_status=shipment.status,
        note=f"Assigned to driver {driver.full_name}",
    ))
    db.session.commit()

    return {"message": "Driver assigned successfully", "shipment": serialize_shipment(shipment)}, 200


# 4. UPDATE STATUS (Drivers & Admins)
@shipments_bp.route("/<int:shipment_id>/status", methods=["PUT"])
@jwt_required()
def update_status(shipment_id):
    user = get_active_user()
    if not user:
        return {"error": "Account unavailable"}, 403

    data = request.get_json(silent=True) or {}
    new_status = (data.get("status") or "").strip()
    note = (data.get("note") or "").strip() or None

    if new_status not in VALID_STATUSES:
        return {"error": f"Invalid status. Must be one of {sorted(VALID_STATUSES)}"}, 400

    if user.role == "driver" and new_status not in DRIVER_ALLOWED_STATUSES:
        return {"error": "Drivers cannot set that status"}, 403

    shipment = db.session.get(Shipment, shipment_id)
    if not shipment:
        return {"error": "Shipment not found"}, 404

    if user.role == "driver" and shipment.driver_id != user.id:
        return {"error": "Unauthorized to update this shipment"}, 403

    if shipment.status == "delivered" and user.role == "driver":
        return {"error": "Delivered shipments cannot be modified by drivers"}, 400

    if new_status in {"delayed", "issue"} and not note:
        return {"error": f"A reason/note is required when marking a shipment as {new_status}"}, 400

    old_status = shipment.status
    shipment.status = new_status

    if new_status == "delayed":
        shipment.delay_reason = note
        if data.get("revised_eta"):
            try:
                shipment.revised_eta = datetime.fromisoformat(data["revised_eta"].replace("Z", "+00:00"))
            except ValueError:
                return {"error": "Invalid revised_eta ISO format"}, 400
    elif new_status == "delivered":
        shipment.delivered_at = datetime.now(timezone.utc)

    db.session.add(ShipmentEvent(
        shipment_id=shipment.id,
        actor_id=user.id,
        event_type="delay_reported" if new_status == "delayed" else "status_change",
        from_status=old_status,
        to_status=new_status,
        note=note,
    ))
    db.session.commit()

    return {"message": f"Status updated to {new_status}", "shipment": serialize_shipment(shipment)}, 200


# 5. GET SINGLE SHIPMENT WITH AUDIT TIMELINE & PROOFS
@shipments_bp.route("/<int:shipment_id>", methods=["GET"])
@jwt_required()
def get_shipment_detail(shipment_id):
    user = get_active_user()
    if not user:
        return {"error": "Account unavailable"}, 403

    shipment = db.session.get(Shipment, shipment_id)
    if not shipment:
        return {"error": "Shipment not found"}, 404

    if user.role == "driver" and shipment.driver_id != user.id:
        return {"error": "Unauthorized"}, 403

    data = serialize_shipment(shipment)
    data["events"] = [
        {
            "id": e.id,
            "shipment_id": e.shipment_id,
            "actor_id": e.actor_id,
            "actor_name": e.actor.full_name if e.actor else None,
            "event_type": e.event_type,
            "from_status": e.from_status,
            "to_status": e.to_status,
            "note": e.note,
            "created_at": e.created_at.isoformat() if e.created_at else None,
        }
        for e in shipment.events
    ]
    data["proofs"] = [
        {
            "id": p.id,
            "shipment_id": p.shipment_id,
            "uploaded_by_id": p.uploaded_by_id,
            "uploaded_by_name": p.uploaded_by.full_name if p.uploaded_by else None,
            "proof_type": p.proof_type,
            "photo_url": p.photo_url,
            "actual_pieces": p.actual_pieces,
            "recipient_name": p.recipient_name,
            "notes": p.notes,
            "created_at": p.created_at.isoformat() if p.created_at else None,
        }
        for p in shipment.proofs
    ]

    return {"shipment": data}, 200


# 6. MARK CLIENT NOTIFIED ABOUT A DELAY / ISSUE (Admin/Dispatcher only)
@shipments_bp.route("/<int:shipment_id>/notify-client", methods=["POST"])
@jwt_required()
def notify_client(shipment_id):
    user = get_active_user()
    if not user:
        return {"error": "Account unavailable"}, 403
    if user.role not in {"admin", "dispatcher"}:
        return {"error": "Unauthorized"}, 403

    shipment = db.session.get(Shipment, shipment_id)
    if not shipment:
        return {"error": "Shipment not found"}, 404

    shipment.client_notified_at = datetime.now(timezone.utc)

    db.session.add(ShipmentEvent(
        shipment_id=shipment.id,
        actor_id=user.id,
        event_type="client_notified",
        note=f"Client ({shipment.client_name}) notified of status: {shipment.status}",
    ))
    db.session.commit()

    return {
        "message": "Client marked as notified",
        "shipment": serialize_shipment(shipment),
    }, 200


# 7. UPLOAD PHOTO PROOF TO CLOUDINARY (Driver / Admin)
@shipments_bp.route("/<int:shipment_id>/proof", methods=["POST"])
@jwt_required()
def upload_proof(shipment_id):
    user = get_active_user()
    if not user:
        return {"error": "Account unavailable"}, 403

    shipment = db.session.get(Shipment, shipment_id)
    if not shipment:
        return {"error": "Shipment not found"}, 404

    if user.role == "driver" and shipment.driver_id != user.id:
        return {"error": "Unauthorized to upload proof for this shipment"}, 403

    photo = request.files.get("photo")
    if not photo:
        return {"error": "Photo file is required"}, 400

    proof_type = (request.form.get("proof_type") or "delivery").strip().lower()
    if proof_type not in {"pickup", "delivery", "issue"}:
        return {"error": "Invalid proof_type. Must be pickup, delivery, or issue"}, 400

    actual_pieces_raw = request.form.get("actual_pieces")
    actual_pieces = None
    if actual_pieces_raw not in (None, ""):
        try:
            actual_pieces = int(actual_pieces_raw)
        except ValueError:
            return {"error": "actual_pieces must be an integer"}, 400

    cloudinary.config(
        cloud_name=os.getenv("CLOUDINARY_CLOUD_NAME"),
        api_key=os.getenv("CLOUDINARY_API_KEY"),
        api_secret=os.getenv("CLOUDINARY_API_SECRET"),
        secure=True,
    )

    try:
        upload_result = cloudinary.uploader.upload(
            photo,
            folder=os.getenv("CLOUDINARY_FOLDER", "logistics/proofs"),
            resource_type="image",
        )
        photo_url = upload_result["secure_url"]
    except Exception as exc:
        return {"error": f"Image upload failed: {str(exc)}"}, 500

    recipient_name = (request.form.get("recipient_name") or "").strip() or None
    notes = (request.form.get("notes") or "").strip() or None

    proof = ShipmentProof(
        shipment_id=shipment.id,
        uploaded_by_id=user.id,
        proof_type=proof_type,
        photo_url=photo_url,
        actual_pieces=actual_pieces,
        recipient_name=recipient_name,
        notes=notes,
    )
    db.session.add(proof)

    shortage_note = ""
    if actual_pieces is not None and actual_pieces != shipment.expected_pieces:
        shortage_note = f" (Count mismatch: {actual_pieces}/{shipment.expected_pieces} pcs)"

    db.session.add(ShipmentEvent(
        shipment_id=shipment.id,
        actor_id=user.id,
        event_type="proof_uploaded",
        note=f"{proof_type.capitalize()} photo uploaded{shortage_note}",
    ))
    db.session.commit()

    return {
        "message": "Proof uploaded successfully",
        "proof": {
            "id": proof.id,
            "proof_type": proof.proof_type,
            "photo_url": proof.photo_url,
            "actual_pieces": proof.actual_pieces,
            "recipient_name": proof.recipient_name,
            "notes": proof.notes,
            "created_at": proof.created_at.isoformat() if proof.created_at else None,
        },
    }, 201


# 8. DELETE SHIPMENT (Admin only)
@shipments_bp.route("/<int:shipment_id>", methods=["DELETE"])
@jwt_required()
def delete_shipment(shipment_id):
    user = get_active_user()
    if not user:
        return {"error": "Account unavailable"}, 403
    if user.role != "admin":
        return {"error": "Only admins can delete shipments"}, 403

    shipment = db.session.get(Shipment, shipment_id)
    if not shipment:
        return {"error": "Shipment not found"}, 404

    db.session.delete(shipment)
    db.session.commit()
    return {"message": "Shipment deleted"}, 200