/**
 * Shared empty-state component (#1188).
 *
 * Several lists (history, schedules, referrals, address book) showed plain
 * "no data" text with no next step. This is the one component all of them
 * should render instead: an icon, a message, and an optional primary
 * action -- accessible (role="status" so assistive tech announces it once,
 * not a live region that re-announces on every render) and translated by
 * the caller (this component takes already-translated strings; it does not
 * own translation keys itself).
 */
import type { ReactNode } from "react";

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  "data-testid"?: string;
}

export function EmptyState({ icon, title, description, actionLabel, onAction, ...rest }: EmptyStateProps) {
  return (
    <div className="empty-state" role="status" data-testid={rest["data-testid"] ?? "empty-state"}>
      {icon && <div className="empty-state__icon" aria-hidden="true">{icon}</div>}
      <p className="empty-state__title">{title}</p>
      {description && <p className="empty-state__description">{description}</p>}
      {actionLabel && onAction && (
        <button type="button" className="empty-state__action" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}
