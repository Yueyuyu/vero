package dev.vero.controller;

import static dev.vero.controller.RequestModeSupport.MODE_HEADER;
import static dev.vero.controller.RequestModeSupport.assertLiveMode;
import static dev.vero.controller.RequestModeSupport.resolveMode;

import dev.vero.dto.ProjectDtos.ProjectInput;
import dev.vero.dto.ProjectDtos.RepoLocationRequest;
import dev.vero.service.CatalogService;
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
public class ProjectController {
  private final CatalogService catalog;

  public ProjectController(CatalogService catalog) {
    this.catalog = catalog;
  }

  @GetMapping("/projects")
  public List<Map<String, Object>> listProjects(
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return catalog.projects(resolveMode(mode));
  }

  @GetMapping("/projects/{id}")
  public Map<String, Object> getProject(
      @PathVariable String id, @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return catalog.project(id, resolveMode(mode));
  }

  @PostMapping("/projects")
  public Map<String, Object> createProject(
      @RequestBody ProjectInput body,
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return catalog.saveProject(null, body, resolveMode(mode));
  }

  @PutMapping("/projects/{id}")
  public Map<String, Object> updateProject(
      @PathVariable String id,
      @RequestBody ProjectInput body,
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    return catalog.saveProject(id, body, resolveMode(mode));
  }

  @DeleteMapping("/projects/{id}")
  public Map<String, Object> deleteProject(
      @PathVariable String id, @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    assertLiveMode(mode);
    return catalog.deleteProject(id);
  }

  @PostMapping("/repos/branches")
  public Map<String, Object> listRepoBranches(
      @RequestBody RepoLocationRequest loc,
      @RequestHeader(value = MODE_HEADER, required = false) String mode) {
    assertLiveMode(mode);
    return catalog.repoBranches(loc.path());
  }
}
