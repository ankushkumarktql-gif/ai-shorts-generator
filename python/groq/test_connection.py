import sys
import os
import logging
from pathlib import Path

# Add project root to sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
sys.path.append(str(root_dir))

import config
from python.groq.key_manager import APIKeyManager
from python.groq.analyze import GroqAnalyzer

logger = logging.getLogger("TestConnection")

def test_groq_rotation_and_connection():
    logger.info("Initializing Groq API rotation and connection test...")
    try:
        # 1. Verify Key Manager loads keys
        manager = APIKeyManager()
        logger.info(f"KeyManager loaded keys: {len(manager.keys)} keys detected.")
        if not manager.has_keys():
            raise ValueError("No keys loaded by APIKeyManager. Check your .env file.")

        # Print all configured key positions safely
        for idx in range(len(manager.keys)):
            logger.info(f"Configured Key Slot #{idx+1}: DETECTED (masked)")

        # 2. Test manual rotation sequence
        logger.info("Testing key rotation indexing...")
        logger.info(manager.get_active_label()) # Using Groq Key #1
        
        if len(manager.keys) > 1:
            manager.rotate_key() # Switched to Groq Key #2
            manager.rotate_key() # Switched to Groq Key #3
            manager.reset_index()
            logger.info("Rotation sequence indexing operates successfully.")

        # 3. Test request using GroqAnalyzer
        logger.info("Initializing GroqAnalyzer for ChatCompletion test...")
        analyzer = GroqAnalyzer()
        response = analyzer._call_groq_with_retries("Hello! Confirm connection by saying 'OK'.")
        
        logger.info(f"Groq API Response: {response}")
        if response:
            print("\n>>> Groq API Key Rotation and Connection: SUCCESSFUL! <<<")
            return True
        else:
            print("\n>>> Groq API Key Rotation and Connection: FAILED <<<")
            return False

    except Exception as e:
        logger.error(f"Rotation test failed: {e}")
        return False

if __name__ == "__main__":
    success = test_groq_rotation_and_connection()
    sys.exit(0 if success else 1)
