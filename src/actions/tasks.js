// Task shortcuts used by the "My tasks" page.

async function completeTask(taskId) {
  const task = store.tasks.find((item) => item.id === taskId);
  if (!task) {
    showToast("That task is no longer available.");
    return;
  }
  if (!canEditRecords()) {
    showToast("Your role is read-only.");
    return;
  }
  const nextTask = { ...task, status: "Complete", updatedAt: new Date().toISOString() };
  const nextTasks = store.tasks.map((item) => item.id === taskId ? nextTask : item);
  const cloudChanges = [{ type: "upsert", resourceId: "tasks", records: [nextTask] }];
  if (await commit({ ...store, tasks: nextTasks }, cloudChanges)) {
    render();
    showToast("Task marked complete.", "success");
  }
}

async function completeHarvest(cropId) {
  const crop = store.crops.find((item) => item.id === cropId);
  if (!crop) {
    showToast("That record is no longer available.");
    return;
  }
  if (!canEditRecords()) {
    showToast("Your role is read-only.");
    return;
  }
  const nextCrop = { ...crop, status: "Harvested", updatedAt: new Date().toISOString() };
  const nextCrops = store.crops.map((item) => item.id === cropId ? nextCrop : item);
  const cloudChanges = [{ type: "upsert", resourceId: "crops", records: [nextCrop] }];
  if (await commit({ ...store, crops: nextCrops }, cloudChanges)) {
    render();
    showToast("Crop marked harvested.", "success");
  }
}
