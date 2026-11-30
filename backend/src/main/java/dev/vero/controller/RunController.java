package dev.vero.controller;

import static dev.vero.controller.RequestModeSupport.MODE_HEADER;
import static dev.vero.controller.RequestModeSupport.resolveMode;

import dev.vero.config.ProblemException;
import dev.vero.service.WorkflowService;
import java.util.Map;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

@RestController
@RequestMapping("/api/runs")
public class RunController {
  private final WorkflowService workflow;

  public RunController(WorkflowService workflow) {
    this.workflow = workflow;
  }

  @PostMapping("/{id}/cancel")
  public Map<String, Object> cancelRun(
      @PathVariable String id, @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return workflow.cancel(id, resolveMode(mode));
  }

  @GetMapping(value = "/{id}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
  public ResponseEntity<StreamingResponseBody> streamEvents(
      @PathVariable String id,
      @RequestHeader(value = "Last-Event-ID", defaultValue = "0") long after,
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    if (after < 0) {
      throw new ProblemException(400, "Invalid event cursor");
    }
    workflow.assertRunAccess(id, resolveMode(mode));
    return ResponseEntity.ok()
        .contentType(MediaType.TEXT_EVENT_STREAM)
        .body(output -> workflow.streamRunEvents(id, after, output));
  }
}
