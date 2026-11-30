package dev.vero.dto;

import java.util.List;
import java.util.Map;

public final class WorkflowDtos {
  private WorkflowDtos() {}

  public record BaseRef(String baseBranch, String baseCommitSha) {}

  public record ApprovalRequest(
      int planVersion, String tool, String idempotencyKey, Map<String, BaseRef> branches) {}

  public record PlanRequest(
      String plan, int planVersion, Map<String, String> branches, String tool) {}

  public record FixRequest(String instruction, List<String> repoIds) {}

  public record CheckUpdateRequest(
      String status, String source, String evidence, int snapshotVersion) {}

  public record CheckCreateRequest(
      String title,
      String category,
      String repoId,
      List<String> paths,
      boolean required,
      String requiredSource) {}
}
