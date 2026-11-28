"""Authentication request and response schemas."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

_MAX_BCRYPT_PASSWORD_BYTES = 72


def _validate_bcrypt_byte_length(value: str) -> str:
    if len(value.encode("utf-8")) > _MAX_BCRYPT_PASSWORD_BYTES:
        raise ValueError(
            f"Password must not exceed {_MAX_BCRYPT_PASSWORD_BYTES} UTF-8 bytes."
        )
    return value


class SignupRequest(BaseModel):
    """Payload to register a new developer account."""

    email: EmailStr
    password: str = Field(min_length=8, max_length=72)
    full_name: str | None = Field(default=None, max_length=120)

    @field_validator("password")
    @classmethod
    def check_password_bytes(cls, value: str) -> str:
        """Enforce bcrypt's 72-byte UTF-8 input ceiling."""
        return _validate_bcrypt_byte_length(value)


class LoginRequest(BaseModel):
    """Payload to authenticate an existing developer account."""

    email: EmailStr
    password: str = Field(min_length=1, max_length=72)

    @field_validator("password")
    @classmethod
    def check_password_bytes(cls, value: str) -> str:
        """Enforce bcrypt's 72-byte UTF-8 input ceiling."""
        return _validate_bcrypt_byte_length(value)


class UserRead(BaseModel):
    """Public user profile returned to authenticated callers."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    full_name: str | None
    created_at: datetime


class TokenResponse(BaseModel):
    """JWT access token response paired with the user profile."""

    access_token: str
    token_type: str = "bearer"
    user: UserRead
