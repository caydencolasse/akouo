"""Which videos may be used for what.

Every clip keeps the licence of the video it came from, so a model can be trained on exactly the
set you are allowed to use:

  open      you may train a model you sell: CC0, public domain, CC BY (credit the author),
            your own recordings, or videos you have written permission for.
  research  experiments only, never the model that ships: non-commercial and no-derivatives
            licences (TED talks are CC BY-NC-ND), share-alike, and research-agreement datasets
            such as LRS2 and LRS3.
  closed    everything else, including the standard YouTube licence. Not downloaded.

This is a filter, not legal advice.
"""

OPEN = {"cc0", "public-domain", "cc-by", "own", "permission"}
RESEARCH = {"cc-by-sa", "cc-by-nc", "cc-by-nc-sa", "cc-by-nd", "cc-by-nc-nd", "research-agreement"}


def from_youtube(text: str | None) -> str:
    """YouTube has two licences: its standard one, and Creative Commons Attribution (CC BY)."""
    t = (text or "").lower()
    return "cc-by" if "creative commons" in t and "attribution" in t else "all-rights-reserved"


def licence_class(licence: str) -> str:
    licence = (licence or "").lower()
    return "open" if licence in OPEN else "research" if licence in RESEARCH else "closed"


def allowed(licence: str, use: set[str]) -> bool:
    return licence_class(licence) in use
