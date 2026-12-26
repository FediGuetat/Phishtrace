interface Props {
  fps: number;
  lampOn: boolean;
  onLamp(): void;
}

export function Header({ fps, lampOn, onLamp }: Props) {
  return (
    <header>
      <div className="logo">
        <img src="/logo.svg" alt="" />
        Phishtrace
      </div>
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
