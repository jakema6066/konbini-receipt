import { useState, type FormEvent } from 'react';
import { askReceipt } from '../lib/qa';
import type { ComputedReceipt, CurrencyCode } from '../lib/types';

interface AskReceiptBoxProps {
  receipt: ComputedReceipt;
  currency: CurrencyCode;
}

const SUGGESTED_QUESTIONS = [
  'What is my biggest holding?',
  'Which token is riskiest?',
  'What is the cash-out gap?',
  'Show my PnL & win rate',
  'How many ramen bowls is this?',
];

export function AskReceiptBox({ receipt, currency }: AskReceiptBoxProps) {
  const [question, setQuestion] = useState('');
  const [lastQuestion, setLastQuestion] = useState<string>('What is the cash-out gap?');

  const result = askReceipt(lastQuestion, receipt, currency);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!question.trim()) return;
    setLastQuestion(question.trim());
    setQuestion('');
  }

  return (
    <section className="panel-card qa-card" aria-label="Ask the receipt">
      <div className="control-label-row">
        <h2 className="qa-heading">Ask the Receipt</h2>
        <span className="control-hint">Deterministic • Grounded in data</span>
      </div>

      <div className="qa-chips" role="group" aria-label="Quick questions">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            className={`qa-chip ${lastQuestion === q ? 'is-active' : ''}`}
            onClick={() => setLastQuestion(q)}
          >
            {q}
          </button>
        ))}
      </div>

      <form className="qa-form" onSubmit={handleSubmit}>
        <label htmlFor="ask-receipt-input" className="sr-only">
          Ask a question about this receipt
        </label>
        <input
          id="ask-receipt-input"
          type="text"
          className="text-input"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about biggest, riskiest, cash-out, PnL, ramen..."
        />
        <button type="submit" className="primary-btn">
          Ask
        </button>
      </form>

      <div className={`qa-answer ${result.matched ? 'qa-matched' : 'qa-fallback'}`} role="status">
        <div className="qa-question-echo">Q: {lastQuestion}</div>
        <p className="qa-answer-text">{result.answer}</p>
      </div>
    </section>
  );
}
