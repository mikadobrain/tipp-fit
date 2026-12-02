import type { Stars as StarCount } from '../../application';

interface Props {
  count: StarCount;
  size?: 'small' | 'large';
}

export function Stars({ count, size = 'small' }: Props) {
  return (
    <span class={`stars stars-${size}`} aria-label={`${count} von 3 Sternen`}>
      {[1, 2, 3].map((i) => (
        <span key={i} class={i <= count ? 'star on' : 'star'} aria-hidden="true">
          ★
        </span>
      ))}
    </span>
  );
}
