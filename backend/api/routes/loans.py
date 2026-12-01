"""Loan endpoints: lend an item, mark it returned, list who has what."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response

from api.dependencies import get_loan_service
from api.schemas.loan import LoanCreate, LoanEntry, LoanResponse, LoanReturn, LoanUpdate
from api.services.loan_service import LoanService

router = APIRouter(tags=["loans"])


@router.get("/loans", response_model=list[LoanEntry])
async def list_loans(
    status: str = Query("active", description="active | overdue | returned | all"),
    service: LoanService = Depends(get_loan_service),
) -> list[LoanEntry]:
    """Loans across all items ('lent out now' by default)."""
    return await service.list_loans(status)


@router.get("/collection-items/{collection_item_id}/loans", response_model=list[LoanResponse])
async def item_loan_history(
    collection_item_id: str, service: LoanService = Depends(get_loan_service)
) -> list[LoanResponse]:
    return await service.history_for_item(collection_item_id)


@router.post(
    "/collection-items/{collection_item_id}/loans", response_model=LoanResponse, status_code=201
)
async def lend_item(
    collection_item_id: str,
    body: LoanCreate,
    service: LoanService = Depends(get_loan_service),
) -> LoanResponse:
    return await service.lend(collection_item_id, body)


@router.post("/loans/{loan_id}/return", response_model=LoanResponse)
async def return_loan(
    loan_id: str,
    body: LoanReturn | None = None,
    service: LoanService = Depends(get_loan_service),
) -> LoanResponse:
    return await service.mark_returned(loan_id, body or LoanReturn())


@router.put("/loans/{loan_id}", response_model=LoanResponse)
async def update_loan(
    loan_id: str, body: LoanUpdate, service: LoanService = Depends(get_loan_service)
) -> LoanResponse:
    return await service.update(loan_id, body)


@router.delete("/loans/{loan_id}", status_code=204, response_class=Response)
async def delete_loan(
    loan_id: str, service: LoanService = Depends(get_loan_service)
) -> Response:
    await service.delete(loan_id)
    return Response(status_code=204)
