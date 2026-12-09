// The decorative band of rounded tiles on the end side of the sign-in backdrop
// (DESIGN.md §4a). Pure decoration: hidden from assistive tech and below lg.

type Tone = 'dim' | 'mid' | 'bright';

const COLUMNS = 7;
const TILES_PER_COLUMN = 18;

// A fixed, hand-tuned sequence so the band is identical on every render and in tests:
// mostly quiet tiles, with a bright one every few steps, offset per column.
const TONE_SEQUENCE: readonly Tone[] = ['dim', 'bright', 'dim', 'mid', 'dim', 'dim', 'bright', 'mid', 'dim', 'mid', 'dim', 'bright', 'dim'];

function toneAt(column: number, row: number): Tone {
  return TONE_SEQUENCE[(row * 3 + column * 5) % TONE_SEQUENCE.length];
}

function TileColumn({ column }: Readonly<{ column: number }>) {
  // Odd columns start half a tile lower, which staggers the grid like a brick wall.
  const staggered = column % 2 === 1;
  return (
    <div className={`flex flex-col gap-4 ${staggered ? 'pt-10' : ''}`}>
      {Array.from({ length: TILES_PER_COLUMN }, (_, row) => (
        <span
          key={row}
          className={`login-tile block w-[52px] shrink-0 ${(row + column) % 2 === 0 ? 'h-[60px]' : 'h-[38px]'}`}
          data-tone={toneAt(column, row)}
        />
      ))}
    </div>
  );
}

export function LoginTileBand() {
  return (
    <div
      className="login-tiles pointer-events-none absolute inset-y-0 end-0 hidden w-[min(32vw,520px)] overflow-hidden lg:block"
      aria-hidden
      data-testid="login-tile-band"
    >
      <div className="-mt-6 flex justify-end gap-4 pe-3">
        {Array.from({ length: COLUMNS }, (_, column) => <TileColumn key={column} column={column} />)}
      </div>
    </div>
  );
}
