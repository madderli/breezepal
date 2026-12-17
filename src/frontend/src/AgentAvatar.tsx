import "./agent-identity.css";

export const agentName = "Breela";

export function AgentName() {
  return <span className="agent-name">{agentName}</span>;
}

export function AgentAvatar({ className }: { className?: string }) {
  return (
    <img
      className={className}
      src="/breezepal-agent-morning.png"
      alt=""
      width={32}
      height={32}
    />
  );
}
