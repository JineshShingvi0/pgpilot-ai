"""Gmail SMTP service for delivering parental consent forms safely."""

from __future__ import annotations

import asyncio
import html
import logging
import smtplib
from email.message import EmailMessage

from app.core.config import get_settings

logger = logging.getLogger(__name__)


def _send_sync_email(msg: EmailMessage, host: str, port: int, user: str, password: str) -> None:
    with smtplib.SMTP(host, port, timeout=10) as server:
        server.starttls()
        server.login(user, password)
        server.send_message(msg)


class EmailService:
    """Delivers transactional parental consent emails without exposing SMTP credentials."""

    @staticmethod
    async def send_parental_consent_email(
        *,
        parent_email: str,
        minor_name: str,
        minor_email: str,
        minor_role: str,
        minor_age: int,
        consent_url: str,
    ) -> bool:
        settings = get_settings()
        smtp_user = settings.SMTP_USER.strip()
        smtp_pass = (
            settings.SMTP_PASSWORD.get_secret_value().strip()
            if settings.SMTP_PASSWORD is not None
            else ""
        )
        if not smtp_user or not smtp_pass or "CHANGE_ME" in smtp_pass:
            logger.warning("Gmail SMTP not configured; skipped sending parental consent email")
            return False

        from_addr = settings.SMTP_FROM_EMAIL.strip() or smtp_user
        msg = EmailMessage()
        msg["Subject"] = "PGPilot AI — Parental Consent Required for Account Activation"
        msg["From"] = from_addr
        msg["To"] = parent_email

        safe_name = html.escape(minor_name)
        safe_email = html.escape(minor_email)
        safe_role = html.escape(minor_role.title())
        safe_url = html.escape(consent_url, quote=True)

        msg.set_content(
            f"Hello,\n\n"
            f"{minor_name} ({minor_email}, age {minor_age}) requested to register as a {minor_role} on PGPilot AI.\n"
            f"Because they are under 18, parental verification via your Gmail is required.\n\n"
            f"Review and sign the consent form here (expires in 48 hours):\n{consent_url}\n\n"
            f"If you did not expect this request, you can reject it on the same page.\n"
        )
        msg.add_alternative(
            f"""<!doctype html>
<html>
  <body style="font-family: Inter, Arial, sans-serif; background:#f2f1ec; padding:24px; color:#141513;">
    <div style="max-width:560px; margin:0 auto; background:#ffffff; border:1px solid #e3e1d8; border-radius:16px; padding:28px;">
      <p style="font-size:12px; font-weight:700; letter-spacing:0.12em; text-transform:uppercase; color:#c85a32; margin:0;">PGPilot AI · Parental Consent</p>
      <h2 style="margin:10px 0 8px;">Approve Under-18 Account Request</h2>
      <p style="font-size:14px; line-height:1.6; color:#4a4d47;">
        <strong>{safe_name}</strong> ({safe_email}, age {minor_age}) requested a <strong>{safe_role}</strong> account on PGPilot AI.
        Because the applicant is under 18 years old, your verified Gmail consent is required before their account can be activated.
      </p>
      <p style="margin:22px 0;">
        <a href="{safe_url}" style="display:inline-block; background:#141513; color:#ffffff; text-decoration:none; padding:12px 22px; border-radius:10px; font-weight:600; font-size:14px;">
          Review &amp; Sign Consent Form
        </a>
      </p>
      <p style="font-size:12px; color:#686a63;">
        This one-time link expires in 48 hours. If you do not recognize this request, open the link and select Reject Consent.
      </p>
    </div>
  </body>
</html>""",
            subtype="html",
        )

        try:
            await asyncio.to_thread(
                _send_sync_email,
                msg,
                settings.SMTP_HOST,
                settings.SMTP_PORT,
                smtp_user,
                smtp_pass,
            )
            return True
        except Exception as exc:
            logger.error("Failed to send parental consent email: %s", type(exc).__name__)
            return False
