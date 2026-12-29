// Width of the dot between the two words: on the second line it falls into the clipped margin.
const DOT = 'w-[1.1em]';

/**
 * "Entregado · S/ 50.00" on the big button. On two lines (a large system text) it reads
 * "Entregado" over "S/ 50.00": the dot never hangs at the end of the first nor opens the second.
 * The dot sits before the amount and the row is shifted left by its width inside a clip, so at
 * the start of a line it is out of sight. A screen reader hears the one plain sentence.
 */
export function DeliveredLabel({ text, amount }: { text: string; amount: string }) {
  return (
    <>
      <span className="sr-only">{`${text} · ${amount}`}</span>
      <span aria-hidden="true" className="block overflow-hidden">
        <span className="-ml-[1.1em] flex flex-wrap">
          <span className="pl-[1.1em]">{text}</span>
          <span className="whitespace-nowrap">
            <span data-dot="" className={`inline-block ${DOT} text-center`}>
              ·
            </span>
            {amount}
          </span>
        </span>
      </span>
    </>
  );
}
