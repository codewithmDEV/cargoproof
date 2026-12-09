from datetime import datetime, timezone
from app.extensions import db


def utcnow():
    return datetime.now(timezone.utc)


class Shipment(db.Model):
    __tablename__ = "shipments"

    id = db.Column(db.Integer, primary_key=True)
    tracking_code = db.Column(db.String(32), unique=True, nullable=False)
    client_name = db.Column(db.String(120), nullable=False)
    client_phone = db.Column(db.String(30), nullable=True)
    client_email = db.Column(db.String(120), nullable=True)
    pickup_address = db.Column(db.Text, nullable=False)
    dropoff_address = db.Column(db.Text, nullable=False)
    cargo_description = db.Column(db.Text, nullable=False)
    expected_pieces = db.Column(db.Integer, nullable=False, default=1)

    # Statuses: pending, assigned, picked_up, in_transit, delayed, delivered, issue
    status = db.Column(db.String(30), nullable=False, default="pending", index=True)

    driver_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True, index=True)
    created_by_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)

    scheduled_eta = db.Column(db.DateTime(timezone=True), nullable=True)
    revised_eta = db.Column(db.DateTime(timezone=True), nullable=True)
    delay_reason = db.Column(db.String(255), nullable=True)
    client_notified_at = db.Column(db.DateTime(timezone=True), nullable=True)
    delivered_at = db.Column(db.DateTime(timezone=True), nullable=True)

    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    # Relationships
    driver = db.relationship("User", foreign_keys=[driver_id], backref="assigned_shipments")
    created_by = db.relationship("User", foreign_keys=[created_by_id], backref="created_shipments")
    events = db.relationship(
        "ShipmentEvent",
        backref="shipment",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="ShipmentEvent.created_at.desc()",
    )
    proofs = db.relationship(
        "ShipmentProof",
        backref="shipment",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="ShipmentProof.created_at.desc()",
    )


class ShipmentEvent(db.Model):
    __tablename__ = "shipment_events"

    id = db.Column(db.Integer, primary_key=True)
    shipment_id = db.Column(db.Integer, db.ForeignKey("shipments.id", ondelete="CASCADE"), nullable=False, index=True)
    actor_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    event_type = db.Column(db.String(40), nullable=False)
    from_status = db.Column(db.String(30), nullable=True)
    to_status = db.Column(db.String(30), nullable=True)
    note = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow, index=True)

    actor = db.relationship("User")


class ShipmentProof(db.Model):
    __tablename__ = "shipment_proofs"

    id = db.Column(db.Integer, primary_key=True)
    shipment_id = db.Column(db.Integer, db.ForeignKey("shipments.id", ondelete="CASCADE"), nullable=False, index=True)
    uploaded_by_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    proof_type = db.Column(db.String(20), nullable=False)  # 'pickup', 'delivery', 'issue'
    photo_url = db.Column(db.Text, nullable=False)
    actual_pieces = db.Column(db.Integer, nullable=True)
    recipient_name = db.Column(db.String(120), nullable=True)
    notes = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    uploaded_by = db.relationship("User")