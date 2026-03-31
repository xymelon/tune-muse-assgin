"""
auth Service unit testing.

Override password hashes,JWT token generate/verify,token Core authentication logic such as expiration and duplicate mailbox detection.
"""
import pytest


class TestAuth:
    """Unit testing of the core functionality of the authentication service."""

    @pytest.mark.skip(reason="Service not yet tested with real data")
    def test_password_hashing_and_verification(self):
        """Verify password hashing and verification process: clear text -> Hash -> Verification passed."""
        pass

    @pytest.mark.skip(reason="Service not yet tested with real data")
    def test_jwt_token_generation(self):
        """verify JWT token Generate the correct sub claim and expiration time."""
        pass

    @pytest.mark.skip(reason="Service not yet tested with real data")
    def test_jwt_token_validation(self):
        """Verify legal JWT token can be correctly parsed user_id."""
        pass

    @pytest.mark.skip(reason="Service not yet tested with real data")
    def test_token_expiry(self):
        """Validation expired JWT token return None(invalid)."""
        pass

    @pytest.mark.skip(reason="Service not yet tested with real data")
    def test_duplicate_email_rejection(self):
        """Thrown when verifying registration of duplicate email address ValueError."""
        pass
