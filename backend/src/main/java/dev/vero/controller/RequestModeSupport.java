package dev.vero.controller;

import dev.vero.config.ProblemException;

final class RequestModeSupport {
  static final String MODE_HEADER = "X-Vero-Mode";

  private RequestModeSupport() {}

  static int resolveMode(String header) {
    if (header == null || "real".equals(header)) {
      return 0;
    }
    if ("demo".equals(header)) {
      return 1;
    }
    throw new ProblemException(400, "Unknown data mode");
  }

  static void assertLiveMode(String header) {
    if (resolveMode(header) != 0) {
      throw new ProblemException(409, "Switch to the local workspace");
    }
  }
}
