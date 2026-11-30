package dev.vero.dto;

public final class ToolDtos {
  private ToolDtos() {}

  public record ToolConfigRequest(String executable, String proxy, String noProxy) {}
}
