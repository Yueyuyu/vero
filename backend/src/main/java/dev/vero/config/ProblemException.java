package dev.vero.config;

public class ProblemException extends RuntimeException {
  private final int status;

  public ProblemException(int status, String message) {
    super(message);
    this.status = status;
  }

  public int status() {
    return status;
  }
}
