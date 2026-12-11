from flask import Blueprint, request
from flask_jwt_extended import (
    create_access_token,
    jwt_required,
    get_jwt_identity,
    verify_jwt_in_request,
)
from app.extensions import db
from app.models.user import User

auth_bp = Blueprint("auth", __name__)
ALLOWED_ROLES = {"admin", "dispatcher", "driver"}


def normalize_phone(phone: str | None) -> str:
    return (phone or "").replace(" ", "").replace("-", "").strip()


@auth_bp.route("/register", methods=["POST"])
def register():
    data = request.get_json(silent=True) or {}

    has_users = db.session.query(User.id).first() is not None
    if has_users:
        verify_jwt_in_request()
        current_user = db.session.get(User, int(get_jwt_identity()))
        if not current_user or not current_user.is_active or current_user.role != "admin":
            return {"error": "Only an active admin can create new accounts"}, 403

    full_name = (data.get("full_name") or "").strip()
    phone = normalize_phone(data.get("phone"))
    password = data.get("password") or ""
    email = (data.get("email") or "").strip().lower() or None
    role = "admin" if not has_users else data.get("role", "driver")

    if not full_name or not phone or not password:
        return {"error": "Missing full_name, phone, or password"}, 400

    if len(password) < 6:
        return {"error": "Password must be at least 6 characters"}, 400

    if role not in ALLOWED_ROLES:
        return {"error": f"Invalid role. Must be one of {sorted(ALLOWED_ROLES)}"}, 400

    if db.session.query(User.id).filter_by(phone=phone).first():
        return {"error": "Phone number already registered"}, 409

    if email and db.session.query(User.id).filter_by(email=email).first():
        return {"error": "Email already registered"}, 409

    new_user = User(
        full_name=full_name,
        phone=phone,
        email=email,
        role=role,
        vehicle_info=(data.get("vehicle_info") or "").strip() or None,
    )
    new_user.set_password(password)

    db.session.add(new_user)
    db.session.commit()

    return {"message": "User created successfully", "user": new_user.to_dict()}, 201


@auth_bp.route("/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or {}
    phone = normalize_phone(data.get("phone"))
    password = data.get("password") or ""

    if not phone or not password:
        return {"error": "Phone and password are required"}, 400

    user = User.query.filter_by(phone=phone).first()

    if not user or not user.check_password(password):
        return {"error": "Invalid phone number or password"}, 401

    if not user.is_active:
        return {"error": "Account is deactivated. Contact your administrator."}, 403

    access_token = create_access_token(
        identity=str(user.id),
        additional_claims={"role": user.role},
    )

    return {
        "message": "Login successful",
        "access_token": access_token,
        "user": user.to_dict(),
    }, 200


@auth_bp.route("/me", methods=["GET"])
@jwt_required()
def get_me():
    user = db.session.get(User, int(get_jwt_identity()))
    if not user:
        return {"error": "User not found"}, 404
    if not user.is_active:
        return {"error": "Account is deactivated"}, 403
    return {"user": user.to_dict()}, 200


@auth_bp.route("/drivers", methods=["GET"])
@jwt_required()
def get_drivers():
    current_user = db.session.get(User, int(get_jwt_identity()))
    if not current_user or not current_user.is_active:
        return {"error": "Account unavailable"}, 403
    if current_user.role not in {"admin", "dispatcher"}:
        return {"error": "Unauthorized"}, 403

    drivers = User.query.filter_by(role="driver").order_by(User.full_name.asc()).all()
    return {"drivers": [d.to_dict() for d in drivers]}, 200


@auth_bp.route("/users/<int:user_id>/reset-password", methods=["PUT"])
@jwt_required()
def admin_reset_password(user_id: int):
    current_user = db.session.get(User, int(get_jwt_identity()))
    if not current_user or not current_user.is_active or current_user.role != "admin":
        return {"error": "Only an active admin can reset passwords"}, 403

    data = request.get_json(silent=True) or {}
    new_password = data.get("new_password") or ""
    if len(new_password) < 6:
        return {"error": "Password must be at least 6 characters"}, 400

    target = db.session.get(User, user_id)
    if not target:
        return {"error": "User not found"}, 404

    target.set_password(new_password)
    db.session.commit()
    return {"message": "Password updated successfully"}, 200


@auth_bp.route("/users/<int:user_id>/toggle-active", methods=["PUT"])
@jwt_required()
def admin_toggle_active(user_id: int):
    current_user = db.session.get(User, int(get_jwt_identity()))
    if not current_user or not current_user.is_active or current_user.role != "admin":
        return {"error": "Only an active admin can update user status"}, 403

    target = db.session.get(User, user_id)
    if not target:
        return {"error": "User not found"}, 404

    if target.id == current_user.id:
        return {"error": "You cannot deactivate your own account"}, 400

    target.is_active = not target.is_active
    db.session.commit()
    return {
        "message": "User status updated",
        "user": target.to_dict(),
    }, 200
