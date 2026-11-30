package dev.vero;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.springframework.context.event.EventListener;

@SpringBootApplication
public class VeroApplication {

  public static void main(String[] args) {
    SpringApplication.run(VeroApplication.class, args);
  }

  @EventListener
  public void onReady(ApplicationReadyEvent event) {
    var context = (WebServerApplicationContext) event.getApplicationContext();
    System.out.println(
        "{\"event\":\"vero.ready\",\"port\":" + context.getWebServer().getPort() + "}");
  }
}
