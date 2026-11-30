package dev.vero.dto;

import java.util.List;

public final class ProjectDtos {
  private ProjectDtos() {}

  public record RepoInput(
      String id,
      String name,
      String role,
      String localPath,
      String defaultBranch,
      String devCmd,
      String verifyCmd) {}

  public record ProjectInput(
      String requestKey,
      String name,
      String description,
      String notesPath,
      List<RepoInput> repos,
      List<String> modules) {}

  public record RepoLocationRequest(String path) {}
}
