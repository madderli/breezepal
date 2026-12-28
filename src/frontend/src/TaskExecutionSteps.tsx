import { Check, X, FileText } from "lucide-react";
import { useState } from "react";
import { Dialog } from "./components";
import { request } from "./api";
import type { RunDetail } from "./RunPanel";
import { statusLabels, type Task } from "./model";

type Preview = { title: string; text?: string; error?: string };

export function TaskExecutionSteps({
  task,
  detail,
  runLabels,
}: {
  task: Task;
  detail: RunDetail | null;
  runLabels: Record<string, string>;
}) {
  const [preview, setPreview] = useState<Preview>();
  const steps = detail?.steps.length
    ? detail.steps.map((step, index) => ({
        id: step.id,
        name:
          step.name ||
          task.steps.find((item) => item.id === step.id)?.name ||
          step.skill,
        current: index === detail.index,
        status:
          index < detail.index || detail.status === "completed"
            ? "已完成"
            : index === detail.index
              ? runLabels[detail.status]
              : "待执行",
      }))
    : task.steps.map((step) => ({
        ...step,
        current: false,
        status: statusLabels[step.status],
      }));

  async function previewFile(title: string, url: string) {
    const pending = { title };
    setPreview(pending);
    try {
      const { content } = await request<{ content: string }>(url);
      setPreview((current) =>
        current === pending ? { title, text: content } : current,
      );
    } catch (error) {
      setPreview((current) =>
        current === pending
          ? { title, error: (error as Error).message }
          : current,
      );
    }
  }

  return (
    <>
      <ol className="task-execution-steps">
        {steps.map((step, index) => {
          const outputs = Object.entries(detail?.artifacts[step.id] ?? {});
          return (
            <li
              key={step.id}
              id={"task-step-" + step.id}
              data-status={step.status.split(" · ")[0]}
            >
              <i aria-hidden="true">
                {step.status === "已完成" ? (
                  <Check size={16} />
                ) : step.status === "失败" ? (
                  <X size={16} />
                ) : (
                  index + 1
                )}
              </i>
              <div className="detail-step">
                <div>
                  <strong>
                    步骤 {index + 1} · {step.name}
                  </strong>
                  <span className="detail-step-state">
                    {step.status.split(" · ")[0]}
                  </span>
                </div>
                {step.current && detail?.error && <p>{detail.error}</p>}
                {outputs.length ? (
                  <ul className="task-step-outputs">
                    {outputs.map(([id, ref]) => {
                      const route = detail?.outputRoutes?.[step.id]?.[id];
                      const title = route?.filename ?? id;
                      const query = `revision=${ref.revision}&sha256=${encodeURIComponent(ref.sha256)}`;
                      const base = `/documents/${encodeURIComponent(ref.id)}`;
                      return (
                        <li key={ref.id}>
                          <FileText size={16} />
                          <div>
                            <strong>{title}</strong>
                            <small>
                              步骤 {index + 1} · {step.name} ·{" "}
                              {route?.root ||
                                detail?.outputDirectory ||
                                task.outputDirectory ||
                                (route?.deliverable ? "交付物" : "过程产出")}
                            </small>
                          </div>
                          {(/\.(md|txt|json)$/i.test(title) || !route) && (
                            <button
                              type="button"
                              onClick={() =>
                                void previewFile(title, `${base}/text?${query}`)
                              }
                            >
                              预览
                            </button>
                          )}
                          <a
                            href={`/api/v1${base}/content?${query}`}
                            aria-label={`下载 ${title}`}
                          >
                            下载
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
      {preview && (
        <Dialog title={preview.title} close={() => setPreview(undefined)}>
          <div className="dialog-body">
            {preview.error ? (
              <p role="alert">{preview.error}</p>
            ) : preview.text === undefined ? (
              <p role="status">正在读取…</p>
            ) : (
              <pre className="task-artifact-preview">{preview.text}</pre>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}
