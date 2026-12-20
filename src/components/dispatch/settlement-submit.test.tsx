import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderStatic } from '../../../tests/support/render-static';
import type { ConfirmPanel } from '../common/confirm-panel';
import { SettlementSubmit } from './settlement-submit';

type PanelProps = Parameters<typeof ConfirmPanel>[0];
const panel = vi.hoisted(() => ({ props: null as unknown }));
vi.mock('@/components/common/confirm-panel', () => ({
  ConfirmPanel: (props: unknown) => {
    panel.props = props;
    return null;
  },
}));

/** What Escape does in the question of the settlement. */
function escapeOf(isRunning: boolean, onBack: () => void): PanelProps['onEscape'] {
  renderStatic(
    <SettlementSubmit
      hasMismatch={false}
      note=""
      onNote={() => undefined}
      problem={null}
      differences={null}
      returns={{ full: 1, empties: 2 }}
      corrected={null}
      isConfirming
      isRunning={isRunning}
      isOnline
      onAsk={() => 'ok'}
      onBack={onBack}
      onConfirm={() => undefined}
    />,
    { path: '/' },
  );
  expect(panel.props).not.toBeNull();
  return (panel.props as PanelProps).onEscape;
}

describe('Escape in the question that settles a shift', () => {
  beforeEach(() => {
    panel.props = null;
  });

  it('goes back while nothing was sent', () => {
    const onBack = vi.fn();
    escapeOf(false, onBack)?.();
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('does nothing while it settles: the answer is on its way', () => {
    expect(escapeOf(true, vi.fn())).toBeUndefined();
  });
});
