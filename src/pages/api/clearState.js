export async function GET() {
    let state = {
        state_counter: 0,
        state: [

        ]
    }

    for (let i = 0; i < import.meta.env.COLUMNS; i++) {
        state["state"].push([]);
    }



    try {

        // Check if the file exists
        if (fs.existsSync('public/state.json')) {
            let saved_state = JSON.parse(fs.readFileSync('public/state.json', 'utf8'));

            // Update the state with the new state
            saved_state["state"] = state["state"];

            fs.writeFileSync("public/state.json", JSON.stringify(saved_state));
        }
        else {
            fs.writeFileSync("public/state.json", JSON.stringify(state));
        }

        return new Response("cleared state", {status: 200});
    }
    catch (e) {
        return new Response(e, {status: 500})

    }

    

    
}