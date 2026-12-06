from fastapi import FastAPI
from pydantic import BaseModel, Field
from decimal import Decimal
from datetime import datetime, timezone
from collections import defaultdict
app = FastAPI(title='FinCore Risk Analytics', version='1.0.0', description='Educational transaction risk flags; not a credit or fraud decision system.')
class Tx(BaseModel):
    amount: Decimal = Field(gt=0)
    currency: str = 'INR'
    customer_id: str
    occurred_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    recent_transaction_count: int = Field(default=0, ge=0)
    usual_amount: Decimal = Field(default=Decimal('0'), ge=0)
@app.get('/health')
def health(): return {'status':'ok','mode':'simulation'}
@app.post('/analyze')
def analyze(tx: Tx):
    flags=[]
    if tx.amount >= Decimal('50000'): flags.append('HIGH_AMOUNT_REVIEW')
    if tx.recent_transaction_count >= 8: flags.append('HIGH_VELOCITY_REVIEW')
    if tx.usual_amount > 0 and tx.amount >= tx.usual_amount * 5: flags.append('UNUSUAL_AMOUNT_REVIEW')
    return {'customer_id':tx.customer_id,'risk_flags':flags,'review_recommended':bool(flags),'disclaimer':'Rules are illustrative decision-support signals only; they do not prove fraud.'}
