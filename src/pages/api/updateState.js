
export async function POST({request}) {
    if (request.headers.get("Content-Type") === "application/json") {
      const body = await request.json();
      const state = body.state;
      const update_counter = body.write_state;

      if (state.length === 0) {
        return new Response("No", {status: 418});
      }
  
      try {
  
        for (let i = 0; i < import.meta.env.COLUMNS; i++) {
          if (state[i].length > import.meta.env.ROWS) {
            return new Response("Column " + i + " is filled to the brim", { status: 418 });
          }
        }
    
        if (state.length > import.meta.env.COLUMNS) {
          return new Response("Too many columns", { status: 418 });
        }

        // Read the current state from the file
        let saved_state = JSON.parse(fs.readFileSync('public/state.json', 'utf8'));

        // Update the state with the new state
        saved_state["state"] = state;
        if (update_counter)
        {
          saved_state["state_counter"] += 1;
        }

        fs.writeFileSync("public/state.json", JSON.stringify(saved_state));
        return new Response("Updated state", { status: 200 });
  
      }
      catch (e) {
        console.log(e);
        return new Response(e, { status: 500 });
      }
    }
  }