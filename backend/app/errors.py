class Problem(Exception):
    """A refusal the client can act on. `code` is stable, `message` is for people."""

    def __init__(self, status: int, code: str, message: str, **details):
        super().__init__(message)
        self.status, self.code, self.message, self.details = status, code, message, details


def missing(what: str = "Record") -> Problem:
    return Problem(404, "not_found", f"{what} was not found in this workspace.")
