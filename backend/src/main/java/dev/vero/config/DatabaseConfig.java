package dev.vero.config;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import javax.sql.DataSource;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.sqlite.SQLiteConfig;

@Configuration
public class DatabaseConfig {

  @Bean
  public DataSource dataSource(LocalSettings settings) {
    SQLiteConfig sqlite = new SQLiteConfig();
    sqlite.enforceForeignKeys(true);
    sqlite.setJournalMode(SQLiteConfig.JournalMode.WAL);
    sqlite.setBusyTimeout(10000);
    sqlite.setTransactionMode(SQLiteConfig.TransactionMode.IMMEDIATE);

    HikariConfig pool = new HikariConfig();
    pool.setJdbcUrl("jdbc:sqlite:" + settings.dataDir().resolve("vero.db"));
    pool.setDataSourceProperties(sqlite.toProperties());
    pool.setMaximumPoolSize(4);
    return new HikariDataSource(pool);
  }
}
