import os
import logging
from pathlib import Path

# Set up logging
logger = logging.getLogger("KeyManager")

class APIKeyManager:
    def __init__(self):
        self.keys = []
        self._load_keys()
        self.active_index = 0

    def _load_keys(self):
        """Loads non-empty Groq API keys from environment variables or central config."""
        import config  # Late import to prevent circular dependency
        
        candidates = [
            config.GROQ_API_KEY_1,
            config.GROQ_API_KEY_2,
            config.GROQ_API_KEY_3
        ]
        
        # Add fallback GROQ_API_KEY if not already present
        if config.GROQ_API_KEY and config.GROQ_API_KEY not in candidates:
            candidates.insert(0, config.GROQ_API_KEY)
            
        for key in candidates:
            clean_key = str(key).strip()
            if clean_key and clean_key not in self.keys:
                self.keys.append(clean_key)

    def get_active_key(self) -> str:
        """Returns the currently active API key string."""
        if not self.keys:
            error_msg = "All configured Groq API keys are unavailable. Please check your keys or wait for the rate limit to reset."
            logger.error(error_msg)
            raise ValueError(error_msg)
            
        return self.keys[self.active_index]

    def get_active_label(self) -> str:
        """Returns a user-friendly label matching the key index (e.g. 'Using Groq Key #1')."""
        if not self.keys:
            return "No active keys"
        return f"Using Groq Key #{self.active_index + 1}"

    def rotate_key(self) -> bool:
        """
        Switches the active index to the next key.
        Returns True if rotated successfully, False if index wrapped back to the start.
        """
        if len(self.keys) <= 1:
            logger.warning("Only 1 Groq API key is configured. Rotation skipped.")
            return False
            
        old_index = self.active_index
        self.active_index = (self.active_index + 1) % len(self.keys)
        
        # Log rotation securely using index numbers
        logger.info(f"Switched to Groq Key #{self.active_index + 1}")
        return self.active_index > old_index

    def has_keys(self) -> bool:
        """Returns True if there is at least one loaded key."""
        return len(self.keys) > 0

    def reset_index(self):
        """Resets key rotation index back to 0."""
        self.active_index = 0
