package dev.vero.service.adapter;

import java.nio.file.Path;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BiConsumer;

public interface ToolAdapter {
  record Outcome(boolean success, String reason, int code, String answer) {}

  String id();

  Outcome invoke(
      Path cwd,
      String stage,
      String prompt,
      AtomicBoolean cancel,
      BiConsumer<String, String> output);
}
