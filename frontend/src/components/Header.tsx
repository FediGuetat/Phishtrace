interface Props {
  fps: number;
  lampOn: boolean;
  onLamp(): void;
  onHome(): void;
}

export function Header({ fps, lampOn, onLamp, onHome }: Props) {
  return (
    <header>
      <button className="logo" title="Back to the start" onClick={onHome}>
        <img src={import.meta.env.BASE_URL + "logo.svg"} alt="" />
        Phishtrace
      </button>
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
