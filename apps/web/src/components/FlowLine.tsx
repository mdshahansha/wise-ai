/** Direction of a payment, drawn as a line of energy from payer to payee. Decorative: the text beside it says who pays whom. */
export function FlowLine() {
  return (
    <svg className="flow-line" width="44" height="12" viewBox="0 0 44 12" aria-hidden="true">
      <line x1="2" y1="6" x2="36" y2="6" />
      <path d="M34 2 L41 6 L34 10" />
    </svg>
  );
}
