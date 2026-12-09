from flask import Flask
from app.config import Config
from app.extensions import db, migrate, jwt, bcrypt, cors
from app import models


def create_app(config_class=Config):
    app = Flask(__name__)
    app.config.from_object(config_class)

    # Init extensions
    db.init_app(app)
    migrate.init_app(app, db)
    jwt.init_app(app)
    bcrypt.init_app(app)
    cors.init_app(app, resources={r"/api/*": {"origins": "*"}})

    # Register blueprints
    from app.routes.auth import auth_bp
    from app.routes.shipment import shipments_bp

    app.register_blueprint(auth_bp, url_prefix="/api/auth")
    app.register_blueprint(shipments_bp, url_prefix="/api/shipments")

    @app.route("/")
    def health_check():
        return {"status": "ok", "message": "Logistics API is running"}

    return app