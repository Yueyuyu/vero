package dev.vero.dto;

import java.util.List;
import java.util.Map;

public final class TaskDtos {
  private TaskDtos() {}

  public record TaskInput(
      String requestKey,
      String projectId,
      String title,
      String requirement,
      String type,
      String scope,
      String priority,
      List<String> modules,
      String ticket,
      String iteration,
      Map<String, String> branches,
      String tool) {}

  public record BranchSelectionRequest(Map<String, String> branches) {}
}
