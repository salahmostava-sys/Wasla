import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AlertTypeIcon } from './AlertCard';

describe('AlertTypeIcon', () => {
  it.each(['residency', 'vehicle_rental', 'unknown-alert-type'])(
    'renders the shared icon resolver for %s alerts',
    (type) => {
      const { container } = render(<AlertTypeIcon type={type} size={16} />);

      expect(container.querySelector('svg')).toHaveAttribute('width', '16');
      expect(container.querySelector('svg')).toHaveAttribute('height', '16');
    },
  );
});
