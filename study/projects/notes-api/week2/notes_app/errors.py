"""errors.py — our own error types. Storage raises them; main.py turns them into HTTP replies."""


class NoteNotFound(Exception):
    def __init__(self, note_id: int):
        self.note_id = note_id


class NoteConflict(Exception):
    def __init__(self, reason: str):
        self.reason = reason
