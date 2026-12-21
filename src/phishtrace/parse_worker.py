import pickle
import sys

from phishtrace.parser import parse_email

if __name__ == "__main__":
    email = parse_email(sys.stdin.buffer.read())
    sys.stdout.buffer.write(pickle.dumps(email))
