import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { Avatar, AvatarGroup, AvatarFallback, AvatarGroupCount, getInitials } from './avatar-group';

describe('Avatar & AvatarGroup Detailed Audit Tests', () => {
  it('helper: getInitials derives correct initials from names', () => {
    expect(getInitials('John Doe')).toBe('JD');
    expect(getInitials('عمرو حامد')).toBe('عح');
    expect(getInitials('Single')).toBe('SI');
    expect(getInitials('')).toBe('?');
    expect(getInitials(undefined)).toBe('?');
  });

  it('anatomy 1: negative margin-inline-start (-ml-3) overlaps avatars without affecting the first child', () => {
    const users = [
      { id: 1, name: 'Alice' },
      { id: 2, name: 'Bob' },
      { id: 3, name: 'Charlie' },
    ];
    const { container } = render(<AvatarGroup users={users} />);
    const avatarWrappers = container.querySelectorAll('div[style*="z-index"]');

    expect(avatarWrappers).toHaveLength(3);
    // First avatar wrapper has NO negative margin
    expect(avatarWrappers[0]).not.toHaveClass('-ml-3');
    // Subsequent avatar wrappers DO have negative margin
    expect(avatarWrappers[1]).toHaveClass('-ml-3');
    expect(avatarWrappers[2]).toHaveClass('-ml-3');
  });

  it('anatomy 2: separation ring uses theme background (ring-background), not hardcoded white', () => {
    const { container } = render(<Avatar name="John Doe" />);
    const avatar = container.firstChild as HTMLElement;

    expect(avatar).toHaveClass('ring-2');
    expect(avatar).toHaveClass('ring-background');
    expect(avatar).not.toHaveClass('ring-white');
  });

  it('anatomy 3: renders AvatarFallback / initials when photo is missing or fails to load', () => {
    render(
      <Avatar name="John Doe" src="https://invalid-domain.example/404.jpg">
        <AvatarFallback>JD</AvatarFallback>
      </Avatar>
    );

    const img = screen.getByRole('img');
    fireEvent.error(img);

    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('JD')).toBeInTheDocument();
  });

  it('anatomy 4: renders AvatarGroupCount (+N) overflow avatar for hidden members', () => {
    render(<AvatarGroupCount count={5} size="md" />);
    const countAvatar = screen.getByText('+5');

    expect(countAvatar).toBeInTheDocument();
    expect(countAvatar).toHaveClass('ring-2');
    expect(countAvatar).toHaveClass('ring-background');
  });

  it('combines max and total to compute exact +N surplus count (e.g. 9 total with max 4 shows +5)', () => {
    const users = Array.from({ length: 9 }, (_, i) => ({ id: i + 1, name: `User ${i + 1}` }));

    render(<AvatarGroup max={4} users={users} />);

    expect(screen.getByText('+5')).toBeInTheDocument();
    const visibleAvatars = screen.getAllByText(/U[1-4]/);
    expect(visibleAvatars).toHaveLength(4);
  });

  it('deterministic stacking order sets explicit z-index for every item', () => {
    const users = [
      { id: 1, name: 'First' },
      { id: 2, name: 'Second' },
      { id: 3, name: 'Third' },
    ];

    const { container } = render(<AvatarGroup users={users} stackingOrder="first-on-top" />);
    const wrappers = container.querySelectorAll('div[style*="z-index"]');

    expect(wrappers[0]).toHaveStyle({ zIndex: 4 });
    expect(wrappers[1]).toHaveStyle({ zIndex: 3 });
    expect(wrappers[2]).toHaveStyle({ zIndex: 2 });
  });
});
