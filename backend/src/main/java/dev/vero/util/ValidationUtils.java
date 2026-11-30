package dev.vero.util;

import dev.vero.config.ProblemException;
import java.util.List;
import java.util.Map;
import java.util.Objects;

public final class ValidationUtils {
  private ValidationUtils() {}

  public static String clean(String value) {
    return value == null ? "" : value.strip();
  }

  public static String initial(String value, String fallback) {
    return clean(value).isEmpty() ? fallback : clean(value);
  }

  public static String needed(String value, String field) {
    if (value == null || value.isBlank()) {
      throw new ProblemException(400, field + " is required");
    }
    return value.trim();
  }

  public static String choice(String value, String... allowed) {
    if (value == null || !List.of(allowed).contains(value)) {
      throw new ProblemException(400, "Invalid value for " + String.join("/", allowed));
    }
    return value;
  }

  public static String str(Map<String, Object> row, String key) {
    return Objects.toString(row.get(key), "");
  }

  public static int num(Map<String, Object> row, String key) {
    return ((Number) row.get(key)).intValue();
  }
}
