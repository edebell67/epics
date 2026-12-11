"""Strict JSON contracts for every AI call. Anything that fails validation is rejected."""
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, conint

Seniority = Literal["junior", "mid", "senior", "lead"]
WorkMode = Literal["onsite", "hybrid", "remote"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class HiringBrief(Strict):
    """The structured brief. None = not known yet; code decides what to ask next."""
    role_title: str | None = None
    seniority: Seniority | None = None
    must_have_skills: list[str] | None = None
    nice_to_have_skills: list[str] | None = None
    location: str | None = None
    work_mode: WorkMode | None = None
    min_years_experience: conint(ge=0, le=40) | None = None
    salary_max_gbp: conint(ge=10_000, le=500_000) | None = None
    right_to_work_uk_required: bool | None = None
    summary: str | None = None


class BriefExtraction(Strict):
    """Brief-extraction output: only fields the employer stated in the message."""
    updates: HiringBrief


class FollowupWording(Strict):
    question: str = Field(max_length=240)


class RankedCandidate(Strict):
    candidate_id: str
    fit_score: conint(ge=0, le=100)
    why: str = Field(max_length=400)
    gaps: list[str] = Field(max_length=4)


class Ranking(Strict):
    top: list[RankedCandidate]


class ReminderCopy(Strict):
    subject: str = Field(max_length=120)
    body: str = Field(max_length=600)
