package dev.vero.controller;

import static dev.vero.controller.RequestModeSupport.MODE_HEADER;
import static dev.vero.controller.RequestModeSupport.resolveMode;

import dev.vero.service.ReadModelService;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class SystemController {
  private final ReadModelService readModels;

  public SystemController(ReadModelService readModels) {
    this.readModels = readModels;
  }

  @GetMapping("/health")
  public Map<String, String> health() {
    return Map.of("status", "ok");
  }

  @GetMapping("/dashboard")
  public Map<String, Object> dashboard(
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return readModels.dashboard(resolveMode(mode));
  }

  @GetMapping("/history")
  public List<Map<String, Object>> history(
      @RequestParam Map<String, String> filters,
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return readModels.tasks(resolveMode(mode), filters, true);
  }

  @GetMapping("/history/report")
  public Map<String, String> report(
      @RequestParam Map<String, String> filters,
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return Map.of("markdown", readModels.report(resolveMode(mode), filters));
  }

  @PostMapping("/demo/reset")
  public Map<String, Object> resetDemo() {
    return readModels.resetDemo();
  }
}
