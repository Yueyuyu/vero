package dev.vero.repository;

import dev.vero.config.ProblemException;
import dev.vero.util.JsonUtils;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.support.TransactionTemplate;

@Repository
public class SqliteStore {
  private static final Set<String> BOOLEAN_COLUMNS = Set.of("demo", "stale", "required");

  private final JdbcTemplate jdbc;
  private final TransactionTemplate tx;

  public SqliteStore(JdbcTemplate jdbc, TransactionTemplate tx) {
    this.jdbc = jdbc;
    this.tx = tx;
  }

  public JdbcTemplate jdbc() {
    return jdbc;
  }

  public <T> T atomic(Supplier<T> action) {
    return tx.execute(status -> action.get());
  }

  public int exec(String sql, Object... args) {
    return jdbc.update(sql, args);
  }

  public List<Map<String, Object>> list(String sql, Object... args) {
    return jdbc.queryForList(sql, args).stream().map(SqliteStore::mapRow).toList();
  }

  public Map<String, Object> one(String sql, Object... args) {
    var rows = list(sql, args);
    if (rows.isEmpty()) {
      throw new ProblemException(404, "Record not found");
    }
    return rows.getFirst();
  }

  private static Map<String, Object> mapRow(Map<String, Object> raw) {
    Map<String, Object> out = new LinkedHashMap<>();
    raw.forEach(
        (key, value) -> {
          String column = key.toLowerCase(Locale.ROOT);
          if (column.endsWith("_json")) {
            column = column.substring(0, column.length() - 5);
            value = JsonUtils.MAPPER.readValue((String) value, Object.class);
          }
          if (BOOLEAN_COLUMNS.contains(column) && value instanceof Number number) {
            value = number.intValue() != 0;
          }
          String[] parts = column.split("_");
          StringBuilder camel = new StringBuilder(parts[0]);
          for (int i = 1; i < parts.length; i++) {
            camel.append(Character.toUpperCase(parts[i].charAt(0))).append(parts[i].substring(1));
          }
          out.put(camel.toString(), value);
        });
    return out;
  }
}
