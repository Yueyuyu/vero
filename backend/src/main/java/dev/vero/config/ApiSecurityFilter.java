package dev.vero.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
public class ApiSecurityFilter extends OncePerRequestFilter {
  private final LocalSettings settings;

  public ApiSecurityFilter(LocalSettings settings) {
    this.settings = settings;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest req, HttpServletResponse res, FilterChain chain)
      throws IOException, ServletException {
    if (!req.getRequestURI().startsWith("/api/")) {
      chain.doFilter(req, res);
      return;
    }

    String host = req.getHeader("Host");
    int port = req.getLocalPort();
    var allowedHosts = Set.of("127.0.0.1:" + port, "localhost:" + port);
    String origin = req.getHeader("Origin");
    boolean hostOk = allowedHosts.contains(Objects.toString(host, "").toLowerCase(Locale.ROOT));
    boolean originOk =
        origin == null
            || settings.origins().contains(origin)
            || (hostOk && origin.equals("http://" + host));

    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Vary", "Origin");
    if (!hostOk || !originOk) {
      reject(res, 403, "Origin or host denied");
      return;
    }
    if (origin != null) {
      res.setHeader("Access-Control-Allow-Origin", origin);
    }
    if ("OPTIONS".equals(req.getMethod())
        && origin != null
        && req.getHeader("Access-Control-Request-Method") != null) {
      res.setHeader(
          "Access-Control-Allow-Headers", "Content-Type,X-Vero-Token,X-Vero-Mode,Last-Event-ID");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
      res.setStatus(204);
      return;
    }

    String token = Objects.toString(req.getHeader("X-Vero-Token"), "");
    if (!MessageDigest.isEqual(
        settings.token().getBytes(StandardCharsets.UTF_8), token.getBytes(StandardCharsets.UTF_8))) {
      reject(res, 401, "Session token required");
      return;
    }
    chain.doFilter(req, res);
  }

  private void reject(HttpServletResponse res, int status, String message) throws IOException {
    res.setStatus(status);
    res.setContentType("application/json");
    res.getWriter().write("{\"message\":\"" + message + "\"}");
  }
}
