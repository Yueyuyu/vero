import java.nio.file.*;

class FixtureCli {
  public static void main(String[] args) throws Exception {
    System.out.println("{\"type\":\"turn.started\"}");
    if (args[1].equals("wait")) {
      System.out.println("fixture.ready " + ProcessHandle.current().pid());
      Thread.sleep(75000);
    }
    if (!args[0].equals("plan")) {
      Path contract = Path.of("contract.txt");
      Files.writeString(
          contract,
          args[0].equals("fix") ? "contract v3\n" : "contract v2\n",
          StandardOpenOption.CREATE,
          StandardOpenOption.TRUNCATE_EXISTING);
      Files.writeString(Path.of("delivery-note.md"), "Verified workspace delivery\n");
    }
    System.out.println(
        "{\"type\":\"item.completed\",\"item\":{\"type\":\"agent_message\",\"text\":\"Review the"
            + " contract and verify each repository.\"}}");
    System.out.println("{\"type\":\"turn.completed\"}");
  }
}
