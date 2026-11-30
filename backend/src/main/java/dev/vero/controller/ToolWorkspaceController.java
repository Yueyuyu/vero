package dev.vero.controller;

import static dev.vero.controller.RequestModeSupport.MODE_HEADER;
import static dev.vero.controller.RequestModeSupport.assertLiveMode;
import static dev.vero.controller.RequestModeSupport.resolveMode;
import static dev.vero.util.ValidationUtils.clean;

import dev.vero.dto.ToolDtos.ToolConfigRequest;
import dev.vero.service.ToolService;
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
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class ToolWorkspaceController {
  private final ToolService tools;
  private final WorkflowService workflow;

  public ToolWorkspaceController(ToolService tools, WorkflowService workflow) {
    this.tools = tools;
    this.workflow = workflow;
  }

  @GetMapping("/tools")
  public Map<String, Object> listTools(
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return tools.summary(resolveMode(mode));
  }

  @PutMapping("/tools/{tool}")
  public Map<String, Object> updateToolConfig(
      @PathVariable String tool,
      @RequestBody ToolConfigRequest body,
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    assertLiveMode(mode);
    tools.configure(tool, clean(body.executable()), clean(body.proxy()), clean(body.noProxy()));
    return tools.config(tool);
  }

  @PostMapping("/tools/{tool}/probe")
  public Map<String, Object> probeTool(
      @PathVariable String tool,
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    assertLiveMode(mode);
    return tools.probe(tool);
  }

  @PostMapping("/tools/workflow-check")
  public Map<String, Object> checkPersonalWorkflow(
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    assertLiveMode(mode);
    return tools.workflowCheck();
  }

  @GetMapping("/workspaces")
  public List<Map<String, Object>> listWorkspaces(
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return workflow.listWorkspaces(resolveMode(mode));
  }

  @DeleteMapping("/workspaces/{id}")
  public Map<String, Object> removeWorkspace(
      @PathVariable String id, @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    assertLiveMode(mode);
    return workflow.removeWorkspace(id);
  }
}
