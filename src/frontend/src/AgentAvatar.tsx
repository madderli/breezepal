import "./agent-identity.css";
import type { AgentDaypart } from "./useTimeGreeting";

export const agentName = "Breela";

export function AgentName() {
  return <span className="agent-name">{agentName}</span>;
}

export function AgentAvatar({ className, daypart }: { className?: string; daypart?: AgentDaypart }) {
  if (daypart) return <span aria-hidden="true" className={["agent-daypart-avatar", className].filter(Boolean).join(" ")} data-daypart={daypart} />;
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
