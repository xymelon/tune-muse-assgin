/**
 * Skeleton The skeleton screen loads placeholder components.
 *
 * Renders a gray rectangular placeholder during data loading, paired with shimmer animation
 * Prompts user that content is loading. Used to replace a blank page or a simple"Loading..."Word.
 *
 * @example
 * ```tsx
 * // Basic usage: default width 100%,high 1em
 * <Skeleton />
 *
 * // Custom size: simulate an avatar
 * <Skeleton width="64px" height="64px" borderRadius="50%" />
 *
 * // Simulate a piece of text
 * <Skeleton width="80%" height="14px" borderRadius="4px" />
 * ```
 */

import './Skeleton.css';

/** Skeleton Component property interface */
interface SkeletonProps {
  /** Placeholder width, supports any CSS length value, default '100%' */
  width?: string;
  /** Placeholder block height, supports any CSS length value, default '1em' */
  height?: string;
  /** Rounded corner size, supports any CSS length value */
  borderRadius?: string;
  /** extra CSS Class name, used for external override styles */
  className?: string;
}

export default function Skeleton({
  width = '100%',
  height = '1em',
  borderRadius,
  className,
}: SkeletonProps) {
  return (
    <div
      className={`skeleton ${className || ''}`}
      style={{ width, height, borderRadius }}
      aria-hidden="true"
    />
  );
}
