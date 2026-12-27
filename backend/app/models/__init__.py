"""SQLAlchemy ORM model exports for Alembic metadata discovery."""

from app.models.base import Base
from app.models.billing import (
    Payment,
    PaymentOrder,
    PaymentReceipt,
    RentLedger,
    UPISubmission,
    WebhookEvent,
    payment_receipt_seq,
)
from app.models.complaint import Complaint
from app.models.intelligence import AIQueryLog, RiskAlert, WeeklyReport
from app.models.platform import PlatformConfig, PlatformEarning
from app.models.property import Bed, Property, Room
from app.models.request import StayRequest
from app.models.tenancy import MoveOutSettlement, Tenancy
from app.models.user import ParentalConsent, User, UserSession

__all__ = [
    "Base",
    "User",
    "ParentalConsent",
    "UserSession",
    "Property",
    "Room",
    "Bed",
    "StayRequest",
    "Tenancy",
    "MoveOutSettlement",
    "RentLedger",
    "PaymentOrder",
    "Payment",
    "PaymentReceipt",
    "UPISubmission",
    "WebhookEvent",
    "payment_receipt_seq",
    "Complaint",
    "RiskAlert",
    "WeeklyReport",
    "AIQueryLog",
    "PlatformConfig",
    "PlatformEarning",
]
