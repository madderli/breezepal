import { Paperclip, X } from "lucide-react";
import { useRef, useState } from "react";
import type { Attachment } from "./model";

export function AttachmentInput({ value, change, existing }: {
  value: File[];
  change: (files: File[]) => void;
  existing: Attachment[];
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  return (
    <div className="task-attachment-toolbar">
      <button className="task-attachment-trigger" type="button" onClick={() => input.current?.click()}>
        <Paperclip size={15} aria-hidden="true" />添加附件
      </button>
      <input
        ref={input}
        aria-label="任务附件"
        hidden
        type="file"
        multiple
        accept=".md,.txt,.pdf,.docx,.xlsx,.png,.jpg,.jpeg"
        onChange={(event) => {
          const files = Array.from(event.target.files || []);
          event.target.value = "";
          if (existing.length + value.length + files.length > 5 ||
            files.some((file) => file.size > 20 * 1024 * 1024 || !/\.(md|txt|pdf|docx|xlsx|png|jpe?g)$/i.test(file.name))) {
            setError("最多 5 个附件，每个不超过 20 MB。请检查文件大小和格式。");
            return;
          }
          setError("");
          change([...value, ...files]);
        }}
      />
      {existing.map((file) => <span key={file.id} className="task-attachment-chip" title={file.name}>{file.name}</span>)}
      {value.map((file, index) => (
        <span className="task-attachment-chip" key={index} title={file.name}>
          <span>{file.name}</span>
          <button type="button" aria-label={`移除附件 ${file.name}`} onClick={() => {
            setError("");
            change(value.filter((_, current) => current !== index));
          }}><X size={13} aria-hidden="true" /></button>
        </span>
      ))}
      {error && <p role="alert" className="wsd-error">{error}</p>}
    </div>
  );
}
