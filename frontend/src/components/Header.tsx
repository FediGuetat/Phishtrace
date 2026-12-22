interface Props {
  fps: number;
  lampOn: boolean;
  onLamp(): void;
  // missing when motion is already on
  onMotion?(): void;
}

export function Header({ fps, lampOn, onLamp, onMotion }: Props) {
  return (
    <header>
      <div className="logo">
        <img src="/logo.svg" alt="" />
        Phishtrace
      </div>
      {onMotion && (
        <button className="btn motion" onClick={onMotion}>
          <span>Motion is off · </span>Turn motion on
        </button>
      )}
      <button
        className="btn lamp"
        aria-pressed={lampOn}
        title="Or press L"
        onClick={onLamp}
      >
        UV lamp
      </button>
      {import.meta.env.DEV && <small>{fps} fps</small>}
    </header>
  );
}
