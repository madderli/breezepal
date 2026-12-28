const taskStates = { pending: "待执行", running: "执行中", review: "待确认", paused: "已暂停", failed: "失败", completed: "已完成", closed: "已关闭" };
const stepStates = { pending: "待执行", running: "执行中", review: "待确认", completed: "已完成", failed: "失败" };

function currentStep(item) {
  const index = item.steps.findIndex((entry) => entry.state !== "completed");
  return index === -1 ? item.steps.length - 1 : index;
}

function childrenOf(item) {
  return tasks.filter((child) => child.parentId === item.id);
}

function unfinishedChildren(item) {
  return childrenOf(item).filter((child) => child.status !== "closed");
}

function predecessorReady(item) {
  return (item.relations || []).every(([direction, id]) => {
    if (direction !== "前置") return true;
    const previous = tasks.find((candidate) => candidate.id === id);
    return previous?.status === "completed" || (previous?.status === "closed" && previous.outcome === "completed");
  });
}

function canStart(item) {
  return predecessorReady(item) && !(item.waitForPause || []).some((id) =>
    tasks.some((candidate) => candidate.id === id && candidate.pauseRequested));
}

function downstreamOf(item) {
  const seen = new Set([item.id]);
  const downstream = [];
  const visit = (id) => {
    for (const candidate of tasks) {
      if (seen.has(candidate.id) || !candidate.relations?.some(([direction, prerequisite]) =>
        direction === "前置" && prerequisite === id)) continue;
      seen.add(candidate.id);
      downstream.push(candidate);
      visit(candidate.id);
    }
  };
  visit(item.id);
  return downstream;
}

function record(item, title, description, index, action = "", visibility = "process") {
  item.timeline.push(event(now(), title, description, index, action, visibility));
}

function demoOutput(item, index) {
  const name = stepsOf(item)[index];
  return artifact(name + "结果.md", "# " + name + "\n\n" + item.title + "的演示结果。", index === item.steps.length - 1,
    index === item.steps.length - 1 ? "任务目录／交付物" : "");
}

function startStep(item) {
  const index = currentStep(item);
  item.status = "running";
  item.steps[index].state = "running";
  item.steps[index].note = "";
  item.prepared = false;
  item.autoRerun = false;
  record(item, stepsOf(item)[index] + " · 执行中", "开始执行当前步骤。", index);
}

function startReadyReruns() {
  for (const item of tasks) {
    if (item.autoRerun && item.status === "pending" && canStart(item)) startStep(item);
  }
}

function finishStep(item) {
  const index = currentStep(item);
  const entry = item.steps[index];
  entry.state = "completed";
  entry.note = "";
  if (!entry.outputs.length) entry.outputs.push(demoOutput(item, index));
  if (index === item.steps.length - 1) {
    item.status = "completed";
    item.pauseRequested = false;
    record(item, "任务已完成", "全部步骤已完成，等待人工关闭。", index, "", "result");
    startReadyReruns();
  } else if (item.pauseRequested) {
    reachPause(item);
  } else {
    startStep(item);
  }
}

function resetSteps(item, index, keep) {
  const outputs = item.steps.slice(index).flatMap((entry) => entry.outputs);
  if (keep && outputs.length) {
    item.archives ??= [];
    item.archives.push({ at: new Date().toLocaleString("zh-CN", { hour12: false }), outputs });
  }
  item.steps = item.steps.map((entry, position) => position < index ? entry : step("pending"));
  item.status = "pending";
  item.reviewKind = "";
  item.prepared = false;
  item.pauseRequested = false;
}

function requestPause(item) {
  item.pauseRequested = true;
  record(item, "已请求暂停", "当前步骤会在安全点停下。", currentStep(item), "", "attention");
}

function reachPause(item) {
  const index = currentStep(item);
  const recovery = item.restartAtSafePoint;
  if (recovery) {
    resetSteps(item, 0, recovery.keep);
    item.restartAtSafePoint = null;
    item.autoRerun = true;
    record(item, "已到安全点", "前置任务重跑后，再按依赖顺序重新执行。", 0, "", "attention");
  } else {
    item.pauseRequested = false;
    item.status = "paused";
    item.steps[index].state = "pending";
    item.steps[index].note = "恢复后从此步骤继续。";
    record(item, "任务已暂停", "当前步骤已到安全点。", index, "resume", "attention");
  }
  startReadyReruns();
}

function rerun(item, index, keep) {
  const affected = downstreamOf(item).filter((candidate) => candidate.status !== "closed" &&
    (candidate.status !== "pending" || candidate.steps.some((entry) => entry.state !== "pending")));
  resetSteps(item, index, keep);
  item.waitForPause = affected.filter((candidate) => candidate.status === "running").map((candidate) => candidate.id);
  for (const child of affected) {
    if (child.status === "running") {
      child.restartAtSafePoint = { keep };
      requestPause(child);
    } else {
      resetSteps(child, 0, keep);
      child.autoRerun = true;
      record(child, "前置任务重新执行", "等待前置任务重新完成。", 0, "", "attention");
    }
  }
  item.autoRerun = true;
  record(item, "已安排重新执行", "从第 " + (index + 1) + " 步重新执行。", index, "", "attention");
  startReadyReruns();
}

function closeTask(item, reason) {
  if (item.status === "running" || item.status === "closed" || unfinishedChildren(item).length) return false;
  item.outcome = item.status;
  item.status = "closed";
  item.prepared = false;
  item.autoRerun = false;
  record(item, "任务已关闭", reason, undefined, "", "result");
  return true;
}
