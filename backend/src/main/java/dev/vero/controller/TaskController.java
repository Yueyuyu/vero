package dev.vero.controller;

import static dev.vero.controller.RequestModeSupport.MODE_HEADER;
import static dev.vero.controller.RequestModeSupport.assertLiveMode;
import static dev.vero.controller.RequestModeSupport.resolveMode;

import dev.vero.dto.TaskDtos.BranchSelectionRequest;
import dev.vero.dto.TaskDtos.TaskInput;
import dev.vero.dto.WorkflowDtos.ApprovalRequest;
import dev.vero.dto.WorkflowDtos.CheckCreateRequest;
import dev.vero.dto.WorkflowDtos.CheckUpdateRequest;
import dev.vero.dto.WorkflowDtos.FixRequest;
import dev.vero.dto.WorkflowDtos.PlanRequest;
import dev.vero.service.CatalogService;
import dev.vero.service.ReadModelService;
import dev.vero.service.WorkflowService;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/tasks")
public class TaskController {
  private final CatalogService catalog;
  private final ReadModelService readModels;
  private final WorkflowService workflow;

  public TaskController(
      CatalogService catalog, ReadModelService readModels, WorkflowService workflow) {
    this.catalog = catalog;
    this.readModels = readModels;
    this.workflow = workflow;
  }

  @GetMapping
  public List<Map<String, Object>> listTasks(
      @RequestParam Map<String, String> filters,
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return readModels.tasks(resolveMode(mode), filters, false);
  }

  @PostMapping
  public Map<String, Object> createTask(
      @RequestBody TaskInput body,
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return catalog.saveTask(null, body, resolveMode(mode));
  }

  @GetMapping("/{id}")
  public Map<String, Object> getTask(
      @PathVariable String id, @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return catalog.detail(id, resolveMode(mode));
  }

  @PutMapping("/{id}")
  public Map<String, Object> updateTask(
      @PathVariable String id,
      @RequestBody TaskInput body,
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return catalog.saveTask(id, body, resolveMode(mode));
  }

  @DeleteMapping("/{id}")
  public Map<String, Object> deleteTask(
      @PathVariable String id, @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    assertLiveMode(mode);
    return catalog.deleteTask(id);
  }

  @PostMapping("/{id}/bases")
  public List<Map<String, Object>> resolveBases(
      @PathVariable String id,
      @RequestBody BranchSelectionRequest selection,
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    assertLiveMode(mode);
    var task = catalog.task(id, 0);
    var branches =
        selection.branches() == null ? CatalogService.branches(task) : selection.branches();
    return catalog.bases(task, branches);
  }

  @PutMapping("/{id}/plan")
  public Map<String, Object> savePlan(
      @PathVariable String id,
      @RequestBody PlanRequest body,
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return workflow.plan(id, body, resolveMode(mode));
  }

  @PostMapping("/{id}/plan")
  public Map<String, Object> generatePlan(
      @PathVariable String id, @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return workflow.generate(id, resolveMode(mode));
  }

  @PostMapping("/{id}/approve")
  public Map<String, Object> approve(
      @PathVariable String id,
      @RequestBody ApprovalRequest body,
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return workflow.approve(id, body, resolveMode(mode));
  }

  @PostMapping("/{id}/execute")
  public Map<String, Object> execute(
      @PathVariable String id, @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return workflow.retry(id, null, resolveMode(mode));
  }

  @PostMapping("/{id}/fix")
  public Map<String, Object> fix(
      @PathVariable String id,
      @RequestBody FixRequest body,
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return workflow.retry(id, body, resolveMode(mode));
  }

  @PostMapping("/{id}/complete")
  public Map<String, Object> complete(
      @PathVariable String id, @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return workflow.complete(id, resolveMode(mode));
  }

  @GetMapping("/{id}/snapshots")
  public List<Map<String, Object>> snapshots(
      @PathVariable String id,
      @RequestParam(required = false) Integer version,
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return workflow.snapshots(id, version, resolveMode(mode));
  }

  @GetMapping("/{id}/verification")
  public List<Map<String, Object>> verificationItems(
      @PathVariable String id, @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return workflow.checks(id, resolveMode(mode));
  }

  @PostMapping("/{id}/verification")
  public Map<String, Object> addVerificationItem(
      @PathVariable String id,
      @RequestBody CheckCreateRequest body,
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return workflow.addCheck(id, body, resolveMode(mode));
  }

  @PutMapping("/{id}/verification/{item}")
  public Map<String, Object> updateVerificationItem(
      @PathVariable String id,
      @PathVariable String item,
      @RequestBody CheckUpdateRequest body,
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return workflow.updateCheck(id, item, body, resolveMode(mode));
  }
}
