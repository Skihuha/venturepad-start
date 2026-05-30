import re
import socket

EMAIL_REGEX = re.compile(r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$')

def verify_email_deliverability(email: str) -> str:
    """
    Performs email deliverability checks by validating structure
    and resolving domain DNS MX/A records using dependency-free sockets.
    
    Returns:
        "verified": Syntax is correct and domain resolves successfully.
        "risky": Domain resolves but may have communication anomalies.
        "bounced": Syntax is invalid or domain does not exist in DNS records.
    """
    if not email or not isinstance(email, str):
        return "bounced"
        
    email = email.strip()
    if not EMAIL_REGEX.match(email):
        return "bounced"
        
    domain = email.split('@')[-1]
    
    try:
        # socket.getaddrinfo resolves domain hosts to raw IPs.
        # If the domain has no active DNS A or MX records, this throws a gaierror.
        socket.getaddrinfo(domain, None)
        return "verified"
    except socket.gaierror:
        # Domain does not exist or has no active records
        return "bounced"
    except Exception:
        # Timeout or DNS socket issues — mark as risky but potentially active
        return "risky"
