import { useEffect, useState } from "react";
import { request } from "./api";
import type { TaskOutputSetting } from "./model";

type Output = { id: string; filename: string; deliverable: boolean };
type Choice = { id: string; name: string };
type OutputStep = Choice & { outputs: Output[] };
type TaskOptions = {
  skills: (Choice & { outputs: Output[] })[];
  workflows: (Choice & { steps: OutputStep[] })[];
};

export function useTaskOptions() {
  const [options, setOptions] = useState<TaskOptions>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    request<TaskOptions>("/tasks/options", { signal: controller.signal })
      .then(setOptions)
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, []);
  return { options, error };
}

export function TaskOutputFields({ steps, settings, onChange }: {
  steps: OutputStep[];
  settings: TaskOutputSetting[];
  onChange: (settings: TaskOutputSetting[]) => void;
}) {
  return (
    <details className="task-create-extra task-output-fields">
      <summary>产出设置</summary>
      <p className="wsd-section-description">可指定本次任务的交付物和保存目录。留空使用本次运行的交付目录。</p>
      {steps.every((step) => !step.outputs.length) && (
        <p className="wsd-section-description">当前配置没有可设置的产出。</p>
      )}
      {steps.map((step, index) => step.outputs.length > 0 && (
        <section key={step.id} className="task-output-step">
          <h4>{step.id === "skill" ? step.name : `步骤 ${index + 1} · ${step.name}`}</h4>
          {step.outputs.map((output) => {
            const setting = settings.find((item) => item.stepId === step.id && item.outputId === output.id);
            const deliverable = setting?.deliverable ?? output.deliverable;
            const update = (deliverable: boolean, directory: string) => {
              const rest = settings.filter((item) => item !== setting);
              onChange(deliverable === output.deliverable && !directory ? rest : [
                ...rest, { stepId: step.id, outputId: output.id, deliverable, directory },
              ]);
            };
            return (
              <div className="task-output-row" key={output.id}>
                <label className="task-output-check">
                  <input type="checkbox" checked={deliverable} onChange={(event) => update(event.target.checked, "")} />
                  <span>交付 {output.filename}</span>
                </label>
                {deliverable && (
                  <input aria-label={`${step.name} · ${output.filename} 交付目录`}
                    placeholder="输入绝对目录路径" maxLength={2000}
                    value={setting?.directory ?? ""} onChange={(event) => update(true, event.target.value)} />
                )}
              </div>
            );
          })}
        </section>
      ))}
    </details>
  );
}
